import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  parseToolEnvelope,
  type RegisteredToolSnapshot,
} from "../../test/helpers/fake-model-context";
import { clearRegistry, getRegistryActions } from "../core/registry";
import {
  type BookingDetails,
  BookingForm,
  type BookingHandlerResult,
  type BookingService,
  type BookingSlot,
} from "./BookingForm";

const services: readonly BookingService[] = [
  { id: "box-braids", label: "Box braids" },
  { id: "knotless", label: "Knotless braids", available: false },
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

async function getTool(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
  name: string,
): Promise<RegisteredToolSnapshot> {
  const tools = await modelContext.getTools();
  const tool = tools.find((item) => item.name === name);
  if (tool === undefined) {
    throw new Error(`Tool '${name}' is not registered.`);
  }
  return tool;
}

async function waitForTools(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
): Promise<void> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(2);
  });
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.1 BookingForm agent actions", () => {
  it("S2.2 and S4 registers check_availability and book_appointment with the designed schemas and annotations", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <BookingForm
        services={services}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await waitForTools(modelContext);

    const checkTool = await getTool(modelContext, "check_availability");
    const bookTool = await getTool(modelContext, "book_appointment");

    expect(checkTool.description).toBe(
      "Checks free appointment times on a date for Book an appointment. Changes nothing.",
    );
    expect(checkTool.annotations).toEqual({ readOnlyHint: true });
    expect(checkTool.inputSchema).toMatchObject({
      type: "object",
      properties: {
        service: {
          type: "string",
          description: "Service ID to check.",
          enum: ["box-braids"],
        },
        date: {
          type: "string",
          description: "Date to check as YYYY-MM-DD in the site's local time.",
        },
      },
      required: ["service", "date"],
    });

    expect(bookTool.description).toBe(
      "Books an appointment for Book an appointment on a chosen date and free time. Creates a booking for the named person.",
    );
    expect(bookTool.annotations).toEqual({ readOnlyHint: false });
    expect(bookTool.inputSchema).toMatchObject({
      type: "object",
      properties: {
        service: {
          type: "string",
          description: "Service ID to book.",
          enum: ["box-braids"],
        },
        date: {
          type: "string",
          description: "Appointment date as YYYY-MM-DD in local time.",
        },
        time: {
          type: "string",
          description: "Free 24-hour start time as HH:MM, such as 14:00.",
        },
        name: {
          type: "string",
          description: "Full name of the person attending.",
        },
        email: {
          type: "string",
          description: "Email address for the booking confirmation.",
        },
      },
      required: ["service", "date", "time", "name", "email"],
    });
  });

  it("S6.1 check_availability returns only free times and announces the result", async () => {
    const { modelContext } = installFakeModelContext();
    const onResult = vi.fn();
    const getSlots = vi.fn(() => [
      "09:00",
      { time: "11:00", available: false },
      { time: "14:00", available: true },
    ]);

    render(
      <BookingForm
        services={services}
        getSlots={getSlots}
        onBook={() => ({ reference: "BK-104" })}
        onResult={onResult}
      />,
    );

    await waitForTools(modelContext);
    const checkTool = await getTool(modelContext, "check_availability");

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(checkTool, {
        service: "box-braids",
        date: "2026-12-05",
      }),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Found 2 free times for Box braids on 2026-12-05: 09:00, 14:00.",
      data: {
        service: "box-braids",
        serviceLabel: "Box braids",
        date: "2026-12-05",
        freeTimes: ["09:00", "14:00"],
      },
    });
    expect(getSlots).toHaveBeenCalledWith("2026-12-05", "box-braids");
    expect(onResult).toHaveBeenCalledWith(parsed.result);
  });

  it("S6.1 book_appointment calls onBook once, returns the reference, then reports already_done", async () => {
    const { modelContext } = installFakeModelContext();
    const onBook = vi.fn((_booking: BookingDetails) => ({
      reference: "BK-104",
    }));
    const onResult = vi.fn();

    render(
      <BookingForm
        services={services}
        getSlots={() => ["09:00", "14:00"]}
        onBook={onBook}
        onResult={onResult}
      />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");
    const input = {
      service: "box-braids",
      date: "2026-12-05",
      time: "14:00",
      name: "Ada Obi",
      email: "ada@example.com",
    };

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary:
        "Booked Box braids on 2026-12-05 at 14:00 for Ada Obi. Reference: BK-104.",
      data: {
        reference: "BK-104",
        service: "box-braids",
        serviceLabel: "Box braids",
        date: "2026-12-05",
        time: "14:00",
        name: "Ada Obi",
        email: "ada@example.com",
      },
    });
    expect(onBook).toHaveBeenCalledTimes(1);
    expect(onBook).toHaveBeenCalledWith(input);
    expect(onResult).toHaveBeenCalledWith(parsed.result);

    const repeat = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );

    expect(repeat.isError).toBe(true);
    expect(repeat.result).toMatchObject({
      ok: false,
      code: "already_done",
      what: "This appointment is already booked (Reference: BK-104).",
    });
    expect(onBook).toHaveBeenCalledTimes(1);
  });

  it("S6.1 rejects a taken time and lists the next free times on the same and next day", async () => {
    const { modelContext } = installFakeModelContext();
    const sameDayTimes: readonly BookingSlot[] = ["15:30", "16:00"];
    const nextDayTimes: readonly BookingSlot[] = ["09:00", "11:00"];
    const getSlots = vi.fn((date: string) =>
      date === "2026-12-05" ? sameDayTimes : nextDayTimes,
    );
    const onBook = vi.fn((_booking: BookingDetails) => ({
      reference: "BK-104",
    }));

    render(
      <BookingForm services={services} getSlots={getSlots} onBook={onBook} />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "box-braids",
        date: "2026-12-05",
        time: "14:00",
        name: "Ada Obi",
        email: "ada@example.com",
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "slot_taken",
      what: "14:00 on 2026-12-05 is no longer free.",
      fix: "Next free times: 2026-12-05 at 15:30, 2026-12-05 at 16:00, 2026-12-06 at 09:00.",
    });
    expect(onBook).not.toHaveBeenCalled();
    expect(getSlots).toHaveBeenCalledWith("2026-12-06", "box-braids");
  });

  it("S5.2 returns every invalid input problem and never calls onBook", async () => {
    const { modelContext } = installFakeModelContext();
    const onBook = vi.fn((_booking: BookingDetails) => ({
      reference: "BK-104",
    }));

    render(
      <BookingForm
        services={services}
        getSlots={() => ["14:00"]}
        onBook={onBook}
      />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "box-braids",
        date: "not-a-date",
        time: "25:00",
        name: "",
        email: "bad-email",
        extra: "unknown",
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Some booking details are missing or invalid.",
      problems: [
        { field: "extra" },
        { field: "date" },
        { field: "time" },
        { field: "name" },
        { field: "email" },
      ],
    });
    expect(onBook).not.toHaveBeenCalled();
  });

  it("S5.3 reports unknown and unavailable services with the available service ids", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <BookingForm
        services={services}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await waitForTools(modelContext);
    const checkTool = await getTool(modelContext, "check_availability");
    const bookTool = await getTool(modelContext, "book_appointment");

    const missing = parseToolEnvelope(
      await modelContext.executeTool(checkTool, {
        service: "missing",
        date: "2026-12-05",
      }),
    );
    expect(missing.result).toMatchObject({
      ok: false,
      code: "not_found",
      what: "That service does not exist on this form.",
      fix: "Choose one of the available services: box-braids.",
    });

    const unavailable = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "knotless",
        date: "2026-12-05",
        time: "09:00",
        name: "Ada Obi",
        email: "ada@example.com",
      }),
    );
    expect(unavailable.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Knotless braids is not available right now.",
      fix: "Choose one of the available services: box-braids.",
    });
  });

  it("S5.6 turns a developer slot_taken failure into next free times and hides thrown messages", async () => {
    const { modelContext } = installFakeModelContext();
    const sameDayTimes: readonly BookingSlot[] = ["14:00", "15:30", "16:00"];
    const nextDayTimes: readonly BookingSlot[] = ["09:00"];
    const getSlots = vi.fn((date: string) =>
      date === "2026-12-05" ? sameDayTimes : nextDayTimes,
    );
    let mode: "slot_taken" | "throw" = "slot_taken";
    const onBook = vi.fn((_booking: BookingDetails): BookingHandlerResult => {
      if (mode === "throw") {
        throw new Error("SECRET_DATABASE_PASSWORD");
      }
      return {
        ok: false,
        code: "slot_taken",
        message: "That time was just taken.",
      };
    });

    render(
      <BookingForm services={services} getSlots={getSlots} onBook={onBook} />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");
    const input = {
      service: "box-braids",
      date: "2026-12-05",
      time: "14:00",
      name: "Ada Obi",
      email: "ada@example.com",
    };

    const slotTaken = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );
    expect(slotTaken.result).toMatchObject({
      ok: false,
      code: "slot_taken",
      what: "That time was just taken.",
      fix: "Next free times: 2026-12-05 at 15:30, 2026-12-05 at 16:00, 2026-12-06 at 09:00.",
    });

    mode = "throw";
    const failed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );
    expect(failed.isError).toBe(true);
    expect(failed.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not save your booking right now.",
    });
    expect(failed.text).not.toContain("SECRET_DATABASE_PASSWORD");
  });

  it("S1.1 updates the human options and the agent allowed values when the services prop changes", async () => {
    const { modelContext } = installFakeModelContext();
    const getSlots = vi.fn(() => ["10:00"]);
    const onBook = vi.fn((_booking: BookingDetails) => ({
      reference: "BK-104",
    }));

    const { rerender } = render(
      <BookingForm
        services={[{ id: "box-braids", label: "Box braids" }]}
        getSlots={getSlots}
        onBook={onBook}
      />,
    );

    await waitForTools(modelContext);

    rerender(
      <BookingForm
        services={[
          { id: "box-braids", label: "Box braids" },
          { id: "knotless", label: "Knotless braids" },
        ]}
        getSlots={getSlots}
        onBook={onBook}
      />,
    );

    expect(
      screen.getByRole("option", { name: "Knotless braids" }),
    ).toBeDefined();

    await waitFor(async () => {
      const tool = await getTool(modelContext, "check_availability");
      expect(tool.inputSchema).toMatchObject({
        properties: {
          service: {
            enum: ["box-braids", "knotless"],
          },
        },
      });
    });

    const checkTool = await getTool(modelContext, "check_availability");
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(checkTool, {
        service: "knotless",
        date: "2026-12-05",
      }),
    );
    expect(parsed.result).toMatchObject({
      ok: true,
      data: { service: "knotless", serviceLabel: "Knotless braids" },
    });
  });

  it("S2.6 and D32 let a person submit supersede an agent that is still looking up slots", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const agentSlots = createDeferred<readonly BookingSlot[]>();
    let nextCallIsDeferred = false;
    const getSlots = vi.fn(
      (): readonly BookingSlot[] | Promise<readonly BookingSlot[]> => {
        if (nextCallIsDeferred) {
          nextCallIsDeferred = false;
          return agentSlots.promise;
        }
        return ["09:00", "14:00"];
      },
    );
    const onBook = vi.fn((_booking: BookingDetails) => ({
      reference: "BK-PERSON",
    }));

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={getSlots}
        onBook={onBook}
      />,
    );

    await waitForTools(modelContext);
    await user.click(await screen.findByRole("radio", { name: "14:00" }));
    await user.type(
      screen.getByRole("textbox", { name: "Your name" }),
      "Ada Obi",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "ada@example.com",
    );

    const bookTool = await getTool(modelContext, "book_appointment");
    const input = {
      service: "box-braids",
      date: "2026-12-05",
      time: "14:00",
      name: "Ada Obi",
      email: "ada@example.com",
    };

    nextCallIsDeferred = true;
    const callsBefore = getSlots.mock.calls.length;
    const agentBook = modelContext.executeTool(bookTool, input);

    await waitFor(() => {
      expect(getSlots.mock.calls.length).toBe(callsBefore + 1);
    });

    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    expect(
      await screen.findByText(
        "Appointment booked: Box braids on 2026-12-05 at 14:00. Reference: BK-PERSON.",
      ),
    ).toBeDefined();
    expect(onBook).toHaveBeenCalledTimes(1);

    let agentRaw = "";
    await act(async () => {
      agentSlots.resolve(["14:00"]);
      agentRaw = await agentBook;
    });

    expect(onBook).toHaveBeenCalledTimes(1);
    expect(parseToolEnvelope(agentRaw).result).toMatchObject({
      ok: false,
      code: "busy",
    });
  });

  it("S2.6 keeps one onBook call at a time and returns busy to a second agent call while a person waits", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const bookingGate = createDeferred<{ readonly reference: string }>();
    const onBook = vi.fn(
      (_booking: BookingDetails): Promise<{ readonly reference: string }> =>
        bookingGate.promise,
    );

    render(
      <BookingForm
        services={services}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00", "14:00"]}
        onBook={onBook}
      />,
    );

    await waitForTools(modelContext);

    const slot = await screen.findByRole("radio", { name: "14:00" });
    await user.click(slot);
    await user.type(
      screen.getByRole("textbox", { name: "Your name" }),
      "Ada Obi",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "ada@example.com",
    );

    const bookTool = await getTool(modelContext, "book_appointment");
    const input = {
      service: "box-braids",
      date: "2026-12-05",
      time: "14:00",
      name: "Ada Obi",
      email: "ada@example.com",
    };

    const agentPromise = modelContext.executeTool(bookTool, input);

    await waitFor(() => {
      expect(onBook).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole("button", { name: "Book appointment" }));

    const waitingButton = await screen.findByRole("button", {
      name: "Booking appointment...",
    });
    expect(waitingButton.hasAttribute("disabled")).toBe(true);

    const secondAgent = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );
    expect(secondAgent.isError).toBe(true);
    expect(secondAgent.result).toMatchObject({
      ok: false,
      code: "busy",
    });
    expect(onBook).toHaveBeenCalledTimes(1);

    await act(async () => {
      bookingGate.resolve({ reference: "BK-104" });
      await agentPromise;
    });

    expect(
      await screen.findByText(
        "This appointment is already booked (Reference: BK-104).",
      ),
    ).toBeDefined();
    expect(onBook).toHaveBeenCalledTimes(1);
  });

  it("S2.4 removes both actions and disables the form when disabled", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <BookingForm
        services={services}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
        disabled
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(2);
      expect(actions.every((action) => action.status === "disabled")).toBe(
        true,
      );
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen
        .getByRole("button", { name: "Book appointment" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S5.2 and S5.3 reports check invalid input, unavailable services, and book not_found", async () => {
    const { modelContext } = installFakeModelContext();
    const withReason: readonly BookingService[] = [
      ...services,
      {
        id: "cornrows",
        label: "Cornrows",
        available: false,
        unavailableReason: "Fully booked today",
      },
    ];

    render(
      <BookingForm
        services={withReason}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await waitForTools(modelContext);
    const checkTool = await getTool(modelContext, "check_availability");
    const bookTool = await getTool(modelContext, "book_appointment");

    const missingDate = parseToolEnvelope(
      await modelContext.executeTool(checkTool, { service: "box-braids" }),
    );
    expect(missingDate.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Check the date and service fields.",
    });

    const unavailable = parseToolEnvelope(
      await modelContext.executeTool(checkTool, {
        service: "cornrows",
        date: "2026-12-05",
      }),
    );
    expect(unavailable.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Cornrows is not available right now.",
      why: "Fully booked today",
    });

    const bookMissing = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "missing",
        date: "2026-12-05",
        time: "09:00",
        name: "Ada Obi",
        email: "ada@example.com",
      }),
    );
    expect(bookMissing.result).toMatchObject({
      ok: false,
      code: "not_found",
      fix: "Use one of the available services: box-braids.",
      next: "Call check_availability for a listed service first.",
    });
  });

  it("S2.6 returns booking-form busy when the other action is already running", async () => {
    const { modelContext } = installFakeModelContext();
    const bookingGate = createDeferred<{ readonly reference: string }>();
    let checkGate: Deferred<readonly BookingSlot[]> | null = null;
    const getSlots = vi.fn(() =>
      checkGate === null ? ["09:00"] : checkGate.promise,
    );
    const onBook = vi.fn((_booking: BookingDetails) => bookingGate.promise);

    render(
      <BookingForm services={services} getSlots={getSlots} onBook={onBook} />,
    );

    await waitForTools(modelContext);
    const checkTool = await getTool(modelContext, "check_availability");
    const bookTool = await getTool(modelContext, "book_appointment");
    const bookInput = {
      service: "box-braids",
      date: "2026-12-05",
      time: "09:00",
      name: "Ada Obi",
      email: "ada@example.com",
    };

    const agentBook = modelContext.executeTool(bookTool, bookInput);
    await waitFor(() => {
      expect(onBook).toHaveBeenCalledTimes(1);
    });

    const checkBusy = parseToolEnvelope(
      await modelContext.executeTool(checkTool, {
        service: "box-braids",
        date: "2026-12-05",
      }),
    );
    expect(checkBusy.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "This booking form is already working on a request.",
    });

    await act(async () => {
      bookingGate.resolve({ reference: "BK-104" });
      await agentBook;
    });

    checkGate = createDeferred<readonly BookingSlot[]>();
    const callsBefore = getSlots.mock.calls.length;
    const agentCheck = modelContext.executeTool(checkTool, {
      service: "box-braids",
      date: "2026-12-05",
    });

    await waitFor(() => {
      expect(getSlots.mock.calls.length).toBe(callsBefore + 1);
    });

    const bookBusy = parseToolEnvelope(
      await modelContext.executeTool(bookTool, bookInput),
    );
    expect(bookBusy.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "This booking form is already working on a request.",
    });

    await act(async () => {
      checkGate?.resolve(["09:00"]);
      await agentCheck;
    });
  });

  it("S5.6 maps onBook not_found and unavailable failures and rejects an empty reference", async () => {
    const { modelContext } = installFakeModelContext();
    let mode: "not_found" | "unavailable" | "empty" = "not_found";
    const onBook = vi.fn((_booking: BookingDetails): BookingHandlerResult => {
      if (mode === "not_found") {
        return { ok: false, code: "not_found" };
      }
      if (mode === "unavailable") {
        return {
          ok: false,
          code: "unavailable",
          message: "Checkout is closed.",
        };
      }
      return { reference: "   " };
    });

    render(
      <BookingForm
        services={services}
        getSlots={() => ["14:00"]}
        onBook={onBook}
      />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");
    const input = {
      service: "box-braids",
      date: "2026-12-05",
      time: "14:00",
      name: "Ada Obi",
      email: "ada@example.com",
    };

    const notFound = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );
    expect(notFound.result).toMatchObject({
      ok: false,
      code: "not_found",
      what: "That service does not exist on this form.",
      fix: "Use one of the available service IDs: box-braids.",
    });

    mode = "unavailable";
    const unavailable = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );
    expect(unavailable.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Checkout is closed.",
      fix: "Choose one of the available services: box-braids.",
    });

    mode = "empty";
    const empty = parseToolEnvelope(
      await modelContext.executeTool(bookTool, input),
    );
    expect(empty.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not save your booking right now.",
    });
  });

  it("S6.1 says no free times remain when the chosen day and next day are both empty", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <BookingForm
        services={services}
        getSlots={() => []}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "box-braids",
        date: "2026-12-05",
        time: "14:00",
        name: "Ada Obi",
        email: "ada@example.com",
      }),
    );

    expect(parsed.result).toMatchObject({
      ok: false,
      code: "slot_taken",
      fix: "No free times remain on 2026-12-05 or 2026-12-06; pick a later date.",
    });
  });

  it("S5.6 reports a plain handler_failed when loading slots for a booking throws", async () => {
    const { modelContext } = installFakeModelContext();
    const getSlots = vi.fn(() => {
      throw new Error("SECRET_SLOT_DETAILS");
    });

    render(
      <BookingForm
        services={services}
        getSlots={getSlots}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "box-braids",
        date: "2026-12-05",
        time: "14:00",
        name: "Ada Obi",
        email: "ada@example.com",
      }),
    );

    expect(parsed.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not save your booking right now.",
    });
    expect(parsed.text).not.toContain("SECRET_SLOT_DETAILS");
  });

  it("S5.2 states the total when more than five booking problems are found", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <BookingForm
        services={services}
        getSlots={() => ["14:00"]}
        onBook={() => ({ reference: "BK-104" })}
      />,
    );

    await waitForTools(modelContext);
    const bookTool = await getTool(modelContext, "book_appointment");

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(bookTool, {
        service: "box-braids",
        date: "bad-date",
        time: "bad-time",
        name: "",
        email: "bad-email",
        extraOne: "x",
        extraTwo: "y",
      }),
    );

    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Some booking details are missing or invalid. 6 fields need attention, showing the first 5.",
    });
  });

  it("S2.9 uses custom action names when supplied", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <BookingForm
        services={services}
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-104" })}
        actionNames={{
          checkAvailability: "check_braids",
          book: "book_braids",
        }}
      />,
    );

    await waitFor(async () => {
      const names = (await modelContext.getTools()).map((tool) => tool.name);
      expect(names).toEqual(["book_braids", "check_braids"]);
    });
  });
});
