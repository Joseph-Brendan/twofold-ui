import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  type ParsedToolEnvelope,
  parseToolEnvelope,
  type RegisteredToolSnapshot,
} from "../../test/helpers/fake-model-context";
import type { HandlerFailure } from "../core/errors";
import { clearRegistry, getRegistryActions } from "../core/registry";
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

const requiredConsentFields: readonly SignupField[] = [
  ...fields.slice(0, 4),
  {
    name: "updates",
    type: "checkbox",
    label: "Send me style tips",
    required: true,
    consent: true,
  },
];

const phoneFields: readonly SignupField[] = [
  { name: "phone", type: "phone", label: "Phone number", required: true },
];

const validInput = {
  name: " Ada Obi ",
  email: " ada@example.com ",
  phone: "+234 803 123 4567",
  message: " I would like box braids. ",
};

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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getResultData(parsed: ParsedToolEnvelope): Record<string, unknown> {
  if (!isPlainRecord(parsed.result)) {
    throw new Error("Expected a result object.");
  }
  if (!isPlainRecord(parsed.result.data)) {
    throw new Error("Expected a data object.");
  }
  return parsed.result.data;
}

function getResultValues(parsed: ParsedToolEnvelope): Record<string, unknown> {
  const data = getResultData(parsed);
  if (!isPlainRecord(data.values)) {
    throw new Error("Expected submitted values.");
  }
  return data.values;
}

function getProblemFields(parsed: ParsedToolEnvelope): readonly unknown[] {
  if (!isPlainRecord(parsed.result) || !Array.isArray(parsed.result.problems)) {
    throw new Error("Expected problems.");
  }
  return parsed.result.problems;
}

function getSchemaProperties(
  schema: object | undefined,
): Record<string, unknown> {
  if (
    schema === undefined ||
    !("properties" in schema) ||
    !isPlainRecord(schema.properties)
  ) {
    throw new Error("Expected schema properties.");
  }
  return schema.properties;
}

async function getTool(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
): Promise<RegisteredToolSnapshot> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  const tools = await modelContext.getTools();
  const tool = tools[0];

  if (tool === undefined) {
    throw new Error("The submit_form tool is not registered.");
  }

  return tool;
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.5 SignupForm agent action", () => {
  it("S6.5 registers only the chosen fields, with the change risk and no consent input", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    const tool = await getTool(modelContext);

    expect(tool).toMatchObject({
      name: "submit_form",
      description:
        "Submits the Contact us form on the page. Sends the entered contact or sign-up details.",
      annotations: {
        readOnlyHint: false,
      },
      inputSchema: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Your name.",
          },
          email: {
            type: "string",
            description: "Email address (email address).",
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
      },
    });
    expect(Object.keys(getSchemaProperties(tool.inputSchema)).sort()).toEqual([
      "email",
      "message",
      "name",
      "phone",
    ]);
    expect(JSON.stringify(tool.inputSchema)).not.toContain("updates");
  });

  it("S6.5 trims values, normalises the phone and calls onSubmit once", async () => {
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn((): SignupHandlerResult => undefined);
    const onResult = vi.fn();

    render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={onSubmit}
        onResult={onResult}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Submitted Contact us.",
      data: {
        submitted: true,
        values: {
          name: "Ada Obi",
          email: "ada@example.com",
          phone: "+2348031234567",
          message: "I would like box braids.",
          updates: false,
        },
      },
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Ada Obi",
      email: "ada@example.com",
      phone: "+2348031234567",
      message: "I would like box braids.",
      updates: false,
    });
    expect(onResult).toHaveBeenCalledWith(parsed.result);
  });

  it("S6.5 sends optional text and checkbox values and uses the default summary", async () => {
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({}));
    const optionalFields: readonly SignupField[] = [
      { name: "phone", type: "phone", label: "Phone number", required: true },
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
    ];

    render(
      <SignupForm
        label="Contact us"
        fields={optionalFields}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText("Your workplace.")).toBeDefined();
    const tool = await getTool(modelContext);
    const first = parseToolEnvelope(
      await modelContext.executeTool(tool, { phone: "0803 123 4567" }),
    );

    expect(first.result).toMatchObject({
      ok: true,
      summary: "Submitted Contact us.",
      data: {
        values: {
          phone: "+2348031234567",
          subscribe: false,
        },
      },
    });
    expect(getResultValues(first)).not.toHaveProperty("company");

    const second = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        phone: "0803 123 4567",
        company: "Ada Ltd",
        subscribe: true,
      }),
    );

    expect(second.isError).toBe(false);
    expect(getResultValues(second)).toMatchObject({
      phone: "+2348031234567",
      company: "Ada Ltd",
      subscribe: true,
    });
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("S5.2 returns an unknown field problem and reports it through onResult", async () => {
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));
    const onResult = vi.fn();

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
        onResult={onResult}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        phone: "0803 123 4567",
        extra: "unexpected",
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "extra" }],
    });
    expect(onResult).toHaveBeenCalledWith(parsed.result);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("S5.2 returns every bad field with a plain what and fix at once", async () => {
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm label="Contact us" fields={fields} onSubmit={onSubmit} />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        name: " ",
        email: "ada",
        phone: "123",
        message: "",
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Some form fields are missing or invalid.",
      why: "One or more fields failed validation.",
      fix: "Fix each field listed in problems. For phone numbers, use a format like 0803 123 4567.",
      next: "Call submit_form again with the corrected fields.",
    });

    const problems = getProblemFields(parsed);
    expect(problems).toHaveLength(4);
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "name",
          what: "'Your name' cannot be blank.",
          fix: "Enter a non-empty value for 'name'.",
        }),
        expect.objectContaining({
          field: "email",
          what: "'Email address' is not a valid email address.",
          fix: "Enter an email address such as ada@example.com.",
        }),
        expect.objectContaining({
          field: "phone",
          what: "'Phone number' is not a valid phone number.",
          fix: "Enter a phone number like 0803 123 4567 or +234 803 123 4567.",
        }),
        expect.objectContaining({
          field: "message",
          what: "'Message' cannot be blank.",
          fix: "Enter a non-empty value for 'message'.",
        }),
      ]),
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("S5.4 states the total and keeps the first five problems when there are more", async () => {
    const { modelContext } = installFakeModelContext();
    const manyFields: readonly SignupField[] = Array.from(
      { length: 6 },
      (_, index): SignupField => ({
        name: `field${String(index)}`,
        type: "name",
        label: `Field ${String(index)}`,
        required: true,
      }),
    );

    render(
      <SignupForm
        label="Contact us"
        fields={manyFields}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(await modelContext.executeTool(tool, {}));

    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Some form fields are missing or invalid. 6 fields need attention; showing the first 5.",
    });
    expect(getProblemFields(parsed)).toHaveLength(5);
  });

  it("S6.5 refuses any agent value for an optional consent box", async () => {
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm label="Contact us" fields={fields} onSubmit={onSubmit} />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        ...validInput,
        updates: true,
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "needs_person",
      what: "An agent cannot set 'Send me style tips'.",
      why: "Only the person using the page is allowed to give consent.",
      fix: "Do not send 'updates'; let the person tick 'Send me style tips' themselves.",
      next: "Ask the person to tick 'Send me style tips' on the page and submit, or call submit_form without 'updates' after they tick it.",
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("S6.5 requires the person to tick a required consent box before an agent can submit", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm
        label="Contact us"
        fields={requiredConsentFields}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText("Requires your own click.")).toBeDefined();
    const tool = await getTool(modelContext);

    const blocked = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );
    expect(blocked.result).toMatchObject({
      ok: false,
      code: "needs_person",
      what: "A person must tick 'Send me style tips' on the page.",
    });
    expect(onSubmit).not.toHaveBeenCalled();

    const consent = screen.getByRole("checkbox", {
      name: /Send me style tips/,
    });
    await user.click(consent);
    expect(Reflect.get(consent, "checked")).toBe(true);

    const allowed = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );
    expect(allowed.isError).toBe(false);
    expect(getResultValues(allowed)).toMatchObject({ updates: true });
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Ada Obi",
      email: "ada@example.com",
      phone: "+2348031234567",
      message: "I would like box braids.",
      updates: true,
    });
  });

  it("S6.5 reads live consent when the person unticks and an agent calls at the same moment", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm
        label="Contact us"
        fields={requiredConsentFields}
        onSubmit={onSubmit}
      />,
    );

    const tool = await getTool(modelContext);
    const consent = screen.getByRole("checkbox", {
      name: /Send me style tips/,
    });

    await user.click(consent);
    expect(Reflect.get(consent, "checked")).toBe(true);

    consent.click();
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "needs_person",
      what: "A person must tick 'Send me style tips' on the page.",
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("S6.5 passes an optional consent box as the person left it and never blocks", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm label="Contact us" fields={fields} onSubmit={onSubmit} />,
    );

    const consent = screen.getByRole("checkbox", {
      name: /Send me style tips/,
    });
    await user.click(consent);
    expect(Reflect.get(consent, "checked")).toBe(true);

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );

    expect(parsed.isError).toBe(false);
    expect(getResultValues(parsed)).toMatchObject({ updates: true });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ updates: true }),
    );
  });

  it("S6.5 reports already_done for an exact repeat and calls onSubmit once", async () => {
    const { modelContext } = installFakeModelContext();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm label="Contact us" fields={fields} onSubmit={onSubmit} />,
    );

    const tool = await getTool(modelContext);
    const first = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );
    expect(first.isError).toBe(false);

    const repeated = parseToolEnvelope(
      await modelContext.executeTool(tool, validInput),
    );
    expect(repeated.isError).toBe(true);
    expect(repeated.result).toMatchObject({
      ok: false,
      code: "already_done",
      what: "This Contact us form was already submitted.",
      why: "Sending the exact same details again would create a duplicate entry.",
      fix: "Do not submit the same details twice.",
      next: "Tell the person their Contact us submission has already been received.",
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("S2.6 returns busy to a second agent while the first submit is running", async () => {
    const { modelContext } = installFakeModelContext();
    const submission = createDeferred<SignupHandlerResult>();
    const onSubmit = vi.fn(() => submission.promise);

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const tool = await getTool(modelContext);
    const firstCall = modelContext.executeTool(tool, {
      phone: "0803 123 4567",
    });
    const second = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        phone: "0803 123 4567",
      }),
    );

    expect(second.isError).toBe(true);
    expect(second.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "This form is already submitting.",
      why: "Only one submission can run at a time.",
      fix: "Wait for the current submission to finish.",
      next: "Wait a moment before calling submit_form again.",
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await act(async () => {
      submission.resolve({ message: "Saved." });
      await firstCall;
    });
  });

  it("S2.6 returns busy to an agent while a person submit is running", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const submission = createDeferred<SignupHandlerResult>();
    const onSubmit = vi.fn(() => submission.promise);

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const tool = await getTool(modelContext);
    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const blocked = parseToolEnvelope(
      await modelContext.executeTool(tool, { phone: "0803 123 4567" }),
    );

    expect(blocked.isError).toBe(true);
    expect(blocked.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "This form is already submitting.",
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await act(async () => {
      submission.resolve({ message: "Saved." });
    });
  });

  it("S2.6 makes a person wait for an agent submit and refuse the duplicate", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const submission = createDeferred<SignupHandlerResult>();
    const onSubmit = vi.fn(() => submission.promise);

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const tool = await getTool(modelContext);
    const agentCall = modelContext.executeTool(tool, {
      phone: "0803 123 4567",
    });

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await act(async () => {
      submission.resolve({ message: "Saved." });
      await agentCall;
    });

    await screen.findByText("This Contact us form was already submitted.");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("S5.5 and S5.6 maps handler failures and hides thrown messages", async () => {
    const { modelContext } = installFakeModelContext();
    let mode: "throw" | "message" = "throw";
    const onSubmit = vi.fn((): SignupHandlerResult => {
      if (mode === "throw") {
        throw new Error("SECRET_SIGNUP_DETAILS");
      }
      const failure: HandlerFailure = {
        ok: false,
        code: "handler_failed",
        message: "The salon inbox is full.",
      };
      return failure;
    });

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const tool = await getTool(modelContext);

    const thrown = parseToolEnvelope(
      await modelContext.executeTool(tool, { phone: "0803 123 4567" }),
    );
    expect(thrown.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not submit Contact us right now.",
      why: "The page could not finish saving the form.",
      fix: "Try submitting again in a moment.",
      next: "Call submit_form again or tell the person submission failed.",
    });
    expect(thrown.text).not.toContain("SECRET_SIGNUP_DETAILS");

    mode = "message";
    const returned = parseToolEnvelope(
      await modelContext.executeTool(tool, { phone: "0803 123 4567" }),
    );
    expect(returned.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "The salon inbox is full.",
    });
  });

  it("S2.4 removes the action when the form is disabled", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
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
        .getByRole("textbox", { name: "Your name" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S6.5 removes the action and records invalid setup when there are no fields", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { modelContext } = installFakeModelContext();

    render(
      <SignupForm
        label="Contact us"
        fields={[]}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("invalid setup");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen.getByText("This form is not available right now."),
    ).toBeDefined();
  });
});
